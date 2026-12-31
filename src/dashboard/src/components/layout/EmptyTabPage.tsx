/**
 * What Watch or Reports says with no run on the page (EmptyTab.tsx gives it
 * its addresses), as a part of its own that asks nothing of the page it is
 * drawn on: with no address given its links are the dashboard's own, so the
 * build can write it into the page's HTML for a visitor the server holds no
 * run for.
 *
 * @module paracosm/dashboard/layout/EmptyTabPage
 */
import type { MouseEvent } from 'react';
import { RUN_END } from '../quickstart/first-screen/words';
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

/** Watch or Reports with no run, or Reports over a digital twin's. */
export type EmptyTabKind = 'watch' | 'reports' | 'twin';

export function EmptyTabPage({ kind, missingReplay = false, href, lastRunHref, onGo }: {
  kind: EmptyTabKind;
  /** The address names a saved run that is not there: the page says so in place of its own words. */
  missingReplay?: boolean;
  /** Where its first link goes: Run, or Watch over a digital twin's run. The dashboard's own address of it when left out. */
  href?: string;
  /** The address of this visitor's last run, while the server holds one. */
  lastRunHref?: string;
  /** A press of the first link, which the page can answer itself. */
  onGo?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const watch = kind === 'watch';
  const twin = kind === 'twin';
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
          <a href={href ?? `/sim?tab=${twin ? 'sim' : 'quickstart'}`} onClick={onGo}>{twin ? OPEN_WATCH : GO_TO_RUN}</a>
          {lastRunHref && !twin && <a href={lastRunHref}>{WATCH_LAST_RUN}</a>}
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
