/**
 * Settings' own row under the frame: its two tabs, and at the row's right
 * end what the next runs use, with the way back to Run beside it. On a
 * phone the status takes a line of its own under the tabs. The tabs follow
 * the pattern of Run's and Studio's: the arrow keys, Home and End choose and
 * focus a tab, and only the chosen one is in the tab order.
 *
 * @module paracosm/dashboard/settings/SettingsTabRow
 */
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import tabStyles from '../quickstart/RunSectionTabs.module.scss';
import { BACK_TO_RUN } from '../quickstart/first-screen/words';
import { WordShape } from '../shared/WordShape';
import { EVENT_LOG, FREE_RUNS_USE_OURS, SETTINGS } from './settingsWords';
import styles from './SettingsScreen.module.scss';

export type SettingsView = 'config' | 'log';

const TABS: ReadonlyArray<{ id: SettingsView; label: string }> = [
  { id: 'config', label: SETTINGS },
  { id: 'log', label: EVENT_LOG },
];

/** The id of a tab, and of the panel it controls. */
export const settingsTabId = (view: SettingsView): string => `settings-tab-${view}`;
export const settingsPanelId = (view: SettingsView): string => `settings-panel-${view}`;

export interface SettingsTabRowProps {
  view: SettingsView;
  onView: (view: SettingsView) => void;
  /** What the next runs use, in a few words; empty while it is not known. */
  status: string;
  /** Said to a screen reader in the status's place once a choice made here changed it. */
  spoken?: string;
  /** Asks for the server's settings again, where they did not load. */
  onRetry?: () => void;
  /** What the tab shown says at the row's right end, before the status: the Event log's count. */
  end?: ReactNode;
}

/**
 * A link to the Run tab. It opens Run in this page, where a key the browser
 * could not store is held.
 */
export function RunLink({ view, className, children }: { view?: SettingsView; className?: string; children: ReactNode }) {
  const navigate = useDashboardNavigation();
  // The address as it is now: the Event log's filters write themselves into it.
  const [href, setHref] = useState(() => createDashboardTabHref(window.location.href, 'quickstart'));
  useEffect(() => setHref(createDashboardTabHref(window.location.href, 'quickstart')), [view]);
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate('quickstart');
  };
  return <a className={className} href={href} onClick={onClick}>{children}</a>;
}

export function SettingsTabRow({ view, onView, status, spoken, onRetry, end }: SettingsTabRowProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'Home' ? 'config' : event.key === 'End' ? 'log'
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (view === 'config' ? 'log' : 'config') : undefined;
    if (next === undefined) return;
    event.preventDefault();
    onView(next);
    document.getElementById(settingsTabId(next))?.focus();
  };

  return (
    <div className={styles.tabFrame} data-testid="settings-tab-row">
      <div className={styles.tabRow}>
        <div role="tablist" aria-label={SETTINGS} className={styles.tabs} data-row="settings tabs">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={settingsTabId(id)}
              aria-controls={settingsPanelId(id)}
              aria-selected={view === id}
              data-chosen={view === id}
              tabIndex={view === id ? 0 : -1}
              className={`${tabStyles.tab} ${styles.tab}`}
              onClick={() => onView(id)}
              onKeyDown={onKeyDown}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={styles.status}>
          {end}
          <p role="status" className={styles.statusWords} data-testid="settings-status">
            {status ? (
              <>
                <span data-part="words" aria-hidden={spoken ? true : undefined}>{status}</span>
                {spoken && <span className="sr-only">{spoken}</span>}
              </>
            ) : <WordShape words={FREE_RUNS_USE_OURS} />}
          </p>
          {onRetry && <button type="button" className={`${styles.link} ${styles.nowrap}`} onClick={onRetry}>Try again</button>}
          <RunLink view={view} className={`${styles.link} ${styles.nowrap}`}>{BACK_TO_RUN}</RunLink>
        </div>
      </div>
    </div>
  );
}
