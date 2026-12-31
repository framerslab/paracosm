import { PlaceholderFrame, PlaceholderLine } from '../shared/Loading';
import styles from './RunStatusBar.module.scss';

/**
 * The run status line's placeholder while a saved run loads: the line's own
 * box (its height, rule and padding) with the status and the run's progress
 * drawn as still blocks. The line stands under every tab, so each keeps its
 * height when the run comes. It says nothing of the run, which is over and has
 * not come, and leaves the words for a wait that is long to the tab over it.
 * It stands in the page the server sends too (src/shell/frames.tsx), so it
 * reads nothing of the page's run.
 */
export function RunStatusBarPlaceholder() {
  return (
    <PlaceholderFrame phase="placeholder" className={`shrink-0 ${styles.bar}`}
      data-placeholder-box="run-status">
      <PlaceholderLine width="9rem" />
      <PlaceholderLine width="12rem" />
    </PlaceholderFrame>
  );
}
