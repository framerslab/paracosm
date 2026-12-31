import { useFeedArrivals } from '../../hooks/feedArrivals';
import { PlaceholderFrame, PlaceholderLine, RETRY, useLoadingPhase, useRetry } from '../shared/Loading';
import { SAVED_RUN_NOT_IN, SAVED_RUN_SLOW } from './frameWords';
import styles from './RunStatusBar.module.scss';

/**
 * The run status line's placeholder while a saved run loads: the line's own
 * box (its height, rule and padding) with the status and the run's progress
 * drawn as still blocks. The line stands under every tab, so each keeps its
 * height when the run comes. It says nothing of the run, which is over and has
 * not come. It stands in the page the server sends too (src/shell/frames.tsx),
 * so it reads nothing of the page's run.
 *
 * A tab that shows the run says itself that the run failed or is slow. Under
 * any other tab this line does, given `onRetry`; `failed` says the run's feed
 * has failed.
 */
export function RunStatusBarPlaceholder({ failed = false, onRetry }: { failed?: boolean; onRetry?: () => void }) {
  const [restart, retry] = useRetry(onRetry);
  // A saved run that is still coming in has not stalled, however long it is.
  const arrivals = useFeedArrivals();
  const phase = useLoadingPhase(true, { key: 'run-status', restart: `${restart}:${arrivals}` });
  if (onRetry && (failed || phase === 'stalled')) {
    return (
      <div className={`shrink-0 ${styles.bar}`} role="status" data-load-problem="">
        <span className={styles.said}>{failed ? SAVED_RUN_NOT_IN : SAVED_RUN_SLOW}</span>
        <button type="button" className={styles.again} onClick={retry}>{RETRY}</button>
      </div>
    );
  }
  return (
    <PlaceholderFrame phase="placeholder" className={`shrink-0 ${styles.bar}`}
      data-placeholder-box="run-status">
      <PlaceholderLine width="9rem" />
      <PlaceholderLine width="12rem" />
    </PlaceholderFrame>
  );
}
