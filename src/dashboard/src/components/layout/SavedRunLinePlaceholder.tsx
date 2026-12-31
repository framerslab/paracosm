/**
 * The line over a saved run (ReplayBanner.tsx) in the page the server sends,
 * before the dashboard's script draws it: what it says of every saved run, a
 * quiet bar as long as the run's name, and its keys where they stand. Both of
 * the line's looks are here and the stylesheet shows one by the window's
 * width, as nothing in the page can be asked yet.
 *
 * `instead` is the line of a saved run played in place of a run: what it says
 * depends on the visitor's day, so its sentence is a bar.
 *
 * @module paracosm/dashboard/layout/SavedRunLinePlaceholder
 */
import { savedRunInsteadWords } from '../quickstart/first-screen/onePress';
import { ADD_KEY_IN_SETTINGS } from '../quickstart/first-screen/words';
import { WordShape } from '../shared/WordShape';
import watchStyles from '../sim/SimView.module.scss';
import styles from './ReplayBanner.module.scss';
import own from './SavedRunLinePlaceholder.module.scss';

/** What a waiting line keeps room for: a name, a day and the line's last words, as long as they are. */
export const SAVED_RUN_NAME_LIKE = ': One Leader and Second Leader on Mars Genesis, saved Nov 18, 6:14 PM. No model is called.';
/** The same on a phone's one row, which names the scenario alone. */
export const SAVED_RUN_SCENARIO_LIKE = ' of Mars Genesis';
/** The line's key that goes back to the live dashboard, and its word on a phone. */
export const LEAVE_REPLAY = { whole: 'Leave the replay', short: 'Leave' } as const;

/** The sentence's room when the saved run plays in place of a run. */
export const SAVED_RUN_INSTEAD_LIKE = { scenario: 'Mars Genesis', resetTime: '4:00 PM PST' } as const;

export function SavedRunLinePlaceholder({ instead = false }: { instead?: boolean }) {
  const key = `${styles.bannerKey} ${own.key}`;
  return (
    <>
      <div className={`${watchStyles.runHead} ${own.wide}`} data-saved-line="">
        <div className={watchStyles.savedRun}>
          {instead
            ? <p><WordShape words={savedRunInsteadWords(SAVED_RUN_INSTEAD_LIKE)} />{' '}<span className={own.link}>{ADD_KEY_IN_SETTINGS}</span></p>
            : <p>Watching a saved run<WordShape words={SAVED_RUN_NAME_LIKE} /></p>}
          <div className={styles.actions}>
            <span className={watchStyles.runKey}>{LEAVE_REPLAY.whole}</span>
            <span className={key}>−</span>
            <span className={key}>×</span>
          </div>
        </div>
      </div>
      <div className={`${watchStyles.runHead} ${own.phone}`} data-compact="" data-saved-line="">
        <div className={styles.compactRow}>
          <span className={`${styles.compactLine} ${own.line}`}>
            {instead ? <WordShape words="No free run left: a saved run" className={styles.compactWaits} />
              : <>Saved run<WordShape words={SAVED_RUN_SCENARIO_LIKE} className={styles.compactWaits} /></>}
          </span>
          <div className={styles.actions}>
            <span className={watchStyles.runKey}>{LEAVE_REPLAY.short}</span>
            <span className={key}>×</span>
          </div>
        </div>
      </div>
    </>
  );
}
