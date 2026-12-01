import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { createDashboardTabHref, createSettingsKeyHref, SETTINGS_KEY_REQUEST, type DashboardTab } from '../../tab-routing';
import { useTheme } from '../../theme/ThemeProvider';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { GITHUB_EVENT, SECTION_EVENT, mountSiteHeader, siteHeaderHtml, type SiteHeaderHandle } from '../../../../../assets/site-header.js';
import '../../../../../assets/site-header.css';
import { sendEvent } from '../../analytics/send';
import { useVisitorState } from './visitorState';
import styles from './TopBar.module.scss';

interface TopBarProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  scenario: ScenarioClientPayload;
  hasEvents: boolean;
  onSave?: () => void;
  onClear?: () => void;
  /**
   * Asks the server to delete its stored runs, saved sessions and run
   * output files, for every visitor. Passed only where the server takes
   * admin writes and this browser holds an admin token; the menu shows
   * Delete server data only then.
   */
  onWipeServer?: () => void;
  /**
   * Called each time the run actions menu opens, so the page can ask again
   * for what decides the menu's items (GET /admin-config) after a failed
   * request.
   */
  onRunActionsOpen?: () => void;
  onWatchStop?: () => void;
  onRunDetails?: () => void;
  /**
   * Opens and closes the How it works card. The header's key says whether
   * the card is open; `howItWorksKeyRef` holds the key the card stands under
   * and returns focus to: How it works where the row shows it, else MORE,
   * whose menu holds How it works on a narrow row. It follows the fold while
   * the card is open.
   */
  onHowItWorks: () => void;
  howItWorksOpen?: boolean;
  howItWorksKeyRef?: RefObject<HTMLButtonElement | null>;
  onCopy?: () => void;
  /**
   * Build + copy a deep link to the current run that opens on the viz
   * tab. Wired only when a `sim_saved` server event has landed during
   * this session (or the dashboard is currently replaying a stored
   * session); the menu item is hidden when no sharable session id
   * exists, so the handler doesn't have to defend against null ids.
   */
  onShareViz?: () => void;
  runExists: boolean;
}

/**
 * The dashboard's header: the one header of every page (assets/site-header.js),
 * the same markup the server writes into the landing page and the API docs,
 * with the dashboard's tabs, How it works, the look and the visitor's state
 * moved through its hooks. The run's actions stand in its slot while a run
 * is on screen.
 */
export function TopBar({
  activeTab, onTabChange, scenario, hasEvents, onSave, onClear, onWipeServer, onRunActionsOpen,
  onWatchStop, onRunDetails, onHowItWorks, howItWorksOpen = false, howItWorksKeyRef, onCopy, onShareViz, runExists,
}: TopBarProps) {
  const { setTheme } = useTheme();
  const visitor = useVisitorState();
  const host = useRef<HTMLDivElement>(null);
  const header = useRef<SiteHeaderHandle | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // The markup is written once; the open tab, the state and How it works
  // move through the header's update, so focus stays where it is.
  const [html] = useState(() => siteHeaderHtml({ page: 'sim', current: activeTab, status: null }));
  const latest = useRef({ onTabChange, onHowItWorks, howItWorksOpen, setTheme, chat: scenario.policies.characterChat });
  latest.current = { onTabChange, onHowItWorks, howItWorksOpen, setTheme, chat: scenario.policies.characterChat };

  useLayoutEffect(() => {
    const bar = host.current?.querySelector<HTMLElement>('.sh-bar');
    if (!bar) return undefined;
    const keyRef = howItWorksKeyRef as MutableRefObject<HTMLElement | null> | undefined;
    const handle = mountSiteHeader(bar, {
      onTab: tab => latest.current.onTabChange(tab),
      tabHref: tab => (tab === 'about' ? '/about' : createDashboardTabHref(window.location.href, tab)),
      onHowItWorks: anchor => {
        if (keyRef) keyRef.current = anchor;
        latest.current.onHowItWorks();
      },
      // The fold moves How it works in and out of the row while the card is
      // open: the card returns focus to the key the row shows for it.
      onHowKey: key => {
        if (keyRef) keyRef.current = key;
      },
      onLook: to => latest.current.setTheme(to),
      onStatus: () => {
        latest.current.onTabChange('settings');
        window.history.replaceState({}, '', createSettingsKeyHref(window.location.href));
        // A Settings tab already open takes the field from this request; one
        // that opens now reads the field from the address.
        window.dispatchEvent(new Event(SETTINGS_KEY_REQUEST));
      },
      // MORE's menu holds How it works on a narrow row: opening the menu closes the card.
      onMenuOpen: () => {
        if (latest.current.howItWorksOpen) latest.current.onHowItWorks();
      },
      showChat: () => latest.current.chat,
    });
    header.current = handle;
    setSlot(handle.slot);
    return () => {
      handle.destroy();
      header.current = null;
    };
    // The header mounts once; `latest` carries the newest props into its hooks.
  }, []);

  useLayoutEffect(() => {
    header.current?.update({ current: activeTab, status: visitor, howOpen: howItWorksOpen });
  }, [activeTab, visitor, howItWorksOpen]);

  // The header says when its GitHub key takes a press; the dashboard counts
  // it under the visitor's analytics choices.
  useEffect(() => {
    const onGithub = () => sendEvent('github_open', { from: 'header' });
    // About leaves the dashboard for the site's About page, as its tab in
    // MORE does: the press counts as that change of section.
    const onSection = (event: Event) => {
      if ((event as CustomEvent<{ id?: string }>).detail?.id === 'about') sendEvent('tab_change', { to: 'about' });
    };
    document.addEventListener(GITHUB_EVENT, onGithub);
    document.addEventListener(SECTION_EVENT, onSection);
    return () => {
      document.removeEventListener(GITHUB_EVENT, onGithub);
      document.removeEventListener(SECTION_EVENT, onSection);
    };
  }, []);

  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRootRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuRef = useFocusTrap<HTMLDivElement>(overflowOpen && runExists);
  useEffect(() => {
    if (!runExists) setOverflowOpen(false);
  }, [runExists]);
  useEffect(() => {
    if (overflowOpen) onRunActionsOpen?.();
  }, [overflowOpen, onRunActionsOpen]);
  useEffect(() => {
    if (!overflowOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOverflowOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      const root = overflowRootRef.current;
      if (!root) return;
      if (!root.contains(e.target as Node)) setOverflowOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [overflowOpen]);

  /** The menu's arrow keys, Home and End move between its actions, as a menu's keys do; Tab closes it. */
  function moveInRunActions(event: ReactKeyboardEvent<HTMLDivElement>) {
    const actions = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (!actions.length) return;
    const at = actions.indexOf(document.activeElement as HTMLElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = (at + 1) % actions.length; break;
      case 'ArrowUp': next = at < 0 ? actions.length - 1 : (at + actions.length - 1) % actions.length; break;
      case 'Home': next = 0; break;
      case 'End': next = actions.length - 1; break;
      case 'Tab':
        // Tab leaves the menu, as it leaves the More menu: the focus trap
        // hands focus back to the menu's key as the menu closes.
        event.preventDefault();
        setOverflowOpen(false);
        return;
      default: return;
    }
    event.preventDefault();
    actions[next]?.focus();
  }

  const runActions = runExists ? (
    <div ref={overflowRootRef} className={styles.overflowAnchor}>
      <button
        type="button"
        onClick={() => setOverflowOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={overflowOpen}
        aria-label={overflowOpen ? 'Close run actions' : 'Open run actions menu'}
        id="run-actions-key"
        title="Run actions"
        className={styles.iconButton}
      >
        ⋯
      </button>
      {overflowOpen && (
        <div
          ref={overflowMenuRef}
          role="menu"
          tabIndex={-1}
          className={styles.overflowMenu}
          onKeyDown={moveInRunActions}
        >
          {onWatchStop && (
            <button role="menuitem" type="button" className={styles.overflowItem}
              onClick={() => { setOverflowOpen(false); onWatchStop(); }}>
              Stop the run
            </button>
          )}
          {onRunDetails && (
            <button role="menuitem" type="button" className={styles.overflowItem}
              onClick={() => { setOverflowOpen(false); onRunDetails(); }}>
              Run details
            </button>
          )}
          {hasEvents && onSave && (
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOverflowOpen(false); onSave(); }}
              className={styles.overflowItem}
              title="Export simulation data as .json"
            >
              Save
            </button>
          )}
          {hasEvents && onShareViz && (
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOverflowOpen(false); onShareViz(); }}
              className={styles.overflowItem}
              title="Copy a deep link that opens this run on the visualization tab"
            >
              Share viz link
            </button>
          )}
          {hasEvents && onCopy && (
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOverflowOpen(false); onCopy(); }}
              className={styles.overflowItem}
              title="Copy simulation summary to clipboard"
            >
              Copy
            </button>
          )}
          {onClear && (
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOverflowOpen(false); onClear(); }}
              className={styles.overflowItem}
              title="Clear in-browser simulation buffer + cached events, and let go of this browser's run on the server, stopping it if it is running. Run history, saved sessions and output files are kept."
            >
              Clear local data
            </button>
          )}
          {onWipeServer && (
            <button
              role="menuitem"
              type="button"
              onClick={() => { setOverflowOpen(false); onWipeServer(); }}
              className={styles.overflowItem}
              title="Delete the server's stored runs, saved sessions and run output files, for every visitor. Pages showing a finished run this server holds, this one included, empty their view of it."
            >
              Delete server data
            </button>
          )}
        </div>
      )}
    </div>
  ) : null;

  return (
    <>
      <div ref={host} className={styles.host} dangerouslySetInnerHTML={{ __html: html }} />
      {slot && runActions ? createPortal(runActions, slot) : null}
    </>
  );
}
