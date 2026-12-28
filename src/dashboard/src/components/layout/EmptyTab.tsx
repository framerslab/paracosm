import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import { forgetInstead } from '../quickstart/first-screen/insteadAddress';
import { atLimitChoice } from '../quickstart/first-screen/launchFailure';
import { useServerFacts } from '../quickstart/first-screen/useServerFacts';
import { RUN_END } from '../quickstart/first-screen/words';
import { buildReplayHref } from './LoadMenu.helpers';
import {
  EMPTY_REPORTS_BODY,
  EMPTY_REPORTS_TITLE,
  EMPTY_WATCH_BODY,
  EMPTY_WATCH_TITLE,
  GO_TO_RUN,
  OPEN_WATCH,
  TWIN_REPORTS_BODY,
  TWIN_REPORTS_TITLE,
  WATCH_LAST_RUN,
} from './frameWords';
import styles from './EmptyTab.module.scss';

/**
 * What Watch (`kind` "watch") or Reports ("reports") shows with no run: its
 * title, a line on how a run gets there, Go to Run, and Watch your last run
 * again when the server still holds this visitor's last run. Over a digital
 * twin's run ("twin") Reports says where to read it, with the way there.
 */
export function EmptyTab({ kind, missingReplay = false }: { kind: 'watch' | 'reports' | 'twin'; missingReplay?: boolean }) {
  const navigate = useDashboardNavigation();
  const { sessions } = useServerFacts();
  const choice = atLimitChoice(sessions.rows);
  const base = typeof window === 'undefined' ? '' : window.location.href;
  const replay = choice.kind === 'own' && base ? buildReplayHref(base, choice.row.id) : undefined;
  const watch = kind === 'watch';
  const twin = kind === 'twin';
  // Leaving a replay that is not there leaves its saved-run marks with it.
  const clean = base && missingReplay ? forgetInstead(new URL(base)) : null;
  clean?.searchParams.delete('replay');
  const runHref = base ? createDashboardTabHref(clean?.href ?? base, 'quickstart') : '/sim?tab=quickstart';

  return (
    <div className={styles.empty}>
      <div className={styles.copy}>
        {missingReplay ? (
          <div role="alert">
            <h2 data-text="heading">This saved run could not be found.</h2>
            <p data-text="body">Check the replay link, or start a new run.</p>
          </div>
        ) : <>
          <h2 data-text="heading">{twin ? TWIN_REPORTS_TITLE : watch ? EMPTY_WATCH_TITLE : EMPTY_REPORTS_TITLE}</h2>
          <p data-text="body">{twin ? TWIN_REPORTS_BODY : watch ? EMPTY_WATCH_BODY : EMPTY_REPORTS_BODY}</p>
        </>}
        <div className={styles.links}>
          <a
            href={twin && base ? createDashboardTabHref(base, 'sim') : runHref}
            onClick={event => {
              if (missingReplay || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigate(twin ? 'sim' : 'quickstart');
            }}
          >
            {twin ? OPEN_WATCH : GO_TO_RUN}
          </a>
          {replay && !twin && <a href={replay}>{WATCH_LAST_RUN}</a>}
        </div>
      </div>
      {watch ? (
        <div className={styles.runLine} data-testid="empty-run-line" aria-hidden="true">
          <ol>{Array.from({ length: 6 }, (_, step) => <li key={step} />)}</ol>
          <span>{RUN_END.verdict}</span>
        </div>
      ) : (
        <ol className={styles.tracks} data-testid="empty-score-tracks" aria-hidden="true">
          {Array.from({ length: 4 }, (_, track) => <li key={track} />)}
        </ol>
      )}
    </div>
  );
}
