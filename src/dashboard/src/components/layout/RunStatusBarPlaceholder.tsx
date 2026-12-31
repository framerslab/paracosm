import { PlaceholderFrame, PlaceholderLine, useLoadingPhase } from '../shared/Loading';
import styles from './RunStatusBar.module.scss';

/**
 * The run status line's placeholder while a saved run loads on Watch or
 * Reports: the line's own box (its height, rule and padding) with the
 * status and the run's progress drawn as still blocks. It says nothing of the
 * run, which is over and has not come. It counts its wait with the tab it
 * sits under (`tab` names the tab's component), and leaves the words for a
 * wait that is long to that tab. It stands in the page the server sends too
 * (src/shell/frames.tsx), so it reads nothing of the page's run.
 */
export function RunStatusBarPlaceholder({ tab }: { tab: string }) {
  const phase = useLoadingPhase(true, { key: `tab:${tab}`, stallMs: 0 });
  return (
    <PlaceholderFrame phase={phase} className={`shrink-0 ${styles.bar}`}
      data-placeholder-box="run-status">
      <PlaceholderLine width="9rem" />
      <PlaceholderLine width="12rem" />
    </PlaceholderFrame>
  );
}
