import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { createDashboardTabHref, DASHBOARD_TABS, type DashboardTab } from '../../tab-routing';
import { useTheme } from '../../theme/ThemeProvider';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { GITHUB_EVENT, SECTION_EVENT, mountSiteHeader, siteHeaderHtml, type SiteHeaderHandle } from '../../../../../assets/site-header.js';
import '../../../../../assets/site-header.css';
import { sendEvent } from '../../analytics/send';
import { RunAgainItem } from './RunAgainItem';
import styles from './TopBar.module.scss';

interface TopBarProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  /** Called as the pointer rests on the key of another tab, or the focus or a press comes to it, ahead of the tab's opening. */
  onTabNear?: (tab: DashboardTab) => void;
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
  /** Opens the run's scenario in Studio's creator; absent for a run whose record names no scenario. */
  onEditScenario?: () => void;
  /**
   * Opens and closes the How it works card, anchored to More.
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
  /** The link the menu copies is a digital twin's, which opens on Watch: the item says Copy link, as its Library row does. */
  sharesTwin?: boolean;
  runExists: boolean;
  /** The run on screen is over: the menu offers to run it again with the next seed. */
  canRunAgain?: boolean;
  /**
   * A saved run on screen whose line is minimized or closed: the menu holds
   * the line's Show and Leave in its place, and its key stands while the run
   * loads too, so the line can always come back.
   */
  replayLine?: { onShow: () => void; onLeave: () => void };
}

/** The visible header control that opens run actions, for restoring focus. */
export function runActionsAnchor(): HTMLElement | null {
  const key = document.getElementById('run-actions-key');
  if (!key || key.getClientRects().length > 0) return key;
  return document.querySelector<HTMLElement>('#root .sh-more');
}

/** How long the pointer stays on a key before the page reads ahead for its tab: one that only passes over the header asks the server nothing. */
const REST_MS = 60;

/**
 * The place, among its links and keys, of the one that has the focus in the
 * header the page came with (src/server/dashboard-page.ts); -1 where none has.
 * This header has the same markup and takes that one's place, so a visitor on
 * the keyboard goes on from where they were.
 */
function reachedKey(): number {
  const bar = typeof document === 'undefined' ? null : document.querySelector('.boot-shell .sh-bar');
  return bar ? Array.from(bar.querySelectorAll('a, button')).findIndex(key => key === document.activeElement) : -1;
}

/**
 * The dashboard's header: the one header of every page (assets/site-header.js),
 * the same markup the server writes into the landing page and the API docs,
 * with the dashboard's tabs, How it works and the look moved through its hooks. The run's actions stand in its slot while a run
 * is on screen, or while a saved run's line is minimized or closed.
 */
export function TopBar({
  activeTab, onTabChange, onTabNear, scenario, hasEvents, onSave, onClear, onWipeServer, onRunActionsOpen,
  onWatchStop, onRunDetails, onEditScenario, onHowItWorks, howItWorksOpen = false, howItWorksKeyRef, onCopy, onShareViz, sharesTwin = false, runExists, canRunAgain = false,
  replayLine,
}: TopBarProps) {
  const { setTheme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const header = useRef<SiteHeaderHandle | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [reached] = useState(reachedKey);
  // Write the markup once so tab updates preserve focus.
  const [html] = useState(() => siteHeaderHtml({ page: 'sim', current: activeTab }));
  const latest = useRef({ onTabChange, onHowItWorks, howItWorksOpen, setTheme, chat: scenario.policies.characterChat });
  latest.current = { onTabChange, onHowItWorks, howItWorksOpen, setTheme, chat: scenario.policies.characterChat };

  useLayoutEffect(() => {
    const bar = host.current?.querySelector<HTMLElement>('.sh-bar');
    if (!bar) return undefined;
    const keyRef = howItWorksKeyRef as MutableRefObject<HTMLElement | null> | undefined;
    if (reached >= 0) bar.querySelectorAll<HTMLElement>('a, button')[reached]?.focus({ preventScroll: true });
    const handle = mountSiteHeader(bar, {
      onTab: tab => latest.current.onTabChange(tab),
      tabHref: tab => (tab === 'about' ? '/about' : createDashboardTabHref(window.location.href, tab)),
      onHowItWorks: anchor => {
        if (keyRef) keyRef.current = anchor;
        latest.current.onHowItWorks();
      },
      onLook: to => latest.current.setTheme(to),
      onMenuOpen: () => {
        if (latest.current.howItWorksOpen) {
          latest.current.onHowItWorks();
          return false;
        }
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
    header.current?.update({ current: activeTab });
  }, [activeTab]);

  // More's menu lists Chat only where the scenario has character chat: the
  // header reads `showChat` again when the scenario's policy changes.
  const chat = scenario.policies.characterChat;
  useLayoutEffect(() => {
    header.current?.update({});
  }, [chat]);

  // The header says when its GitHub key takes a press; the dashboard counts
  // it under the visitor's analytics choices.
  useEffect(() => {
    const onGithub = () => sendEvent('github_open', { from: 'header' });
    // About leaves the dashboard for the site's About page, from the row or
    // from MORE's menu where the row has folded it: the press counts as that
    // change of section.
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
  const hasRunActions = runExists || replayLine !== undefined;
  const overflowMenuRef = useFocusTrap<HTMLDivElement>(overflowOpen && hasRunActions);
  useEffect(() => {
    if (!hasRunActions) setOverflowOpen(false);
  }, [hasRunActions]);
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

  const runActions = hasRunActions ? (
    <div ref={overflowRootRef} className={styles.overflowAnchor}>
      <button
        type="button"
        onClick={() => setOverflowOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={overflowOpen}
        aria-label={overflowOpen ? 'Close run actions' : 'Open run actions menu'}
        id="run-actions-key"
        data-run-over={canRunAgain || undefined}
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
          {replayLine && (
            <>
              <button role="menuitem" type="button" className={styles.overflowItem}
                onClick={() => { setOverflowOpen(false); replayLine.onShow(); }}>
                Show the replay line
              </button>
              <button role="menuitem" type="button" className={styles.overflowItem}
                onClick={() => { setOverflowOpen(false); replayLine.onLeave(); }}>
                Leave the replay
              </button>
            </>
          )}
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
          {canRunAgain && <RunAgainItem className={styles.overflowItem} wordsClassName={styles.overflowWords} />}
          {onEditScenario && (
            <button role="menuitem" type="button" className={styles.overflowItem}
              onClick={() => { setOverflowOpen(false); onEditScenario(); }}>
              Edit this scenario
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
              title={sharesTwin ? 'Copy a link that opens this digital twin on Watch' : 'Copy a deep link that opens this run on the visualization tab'}
            >
              {sharesTwin ? 'Copy link' : 'Share viz link'}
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

  // The key the pointer rests on, until it has rested there long enough to be going to press it.
  const resting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopResting = () => clearTimeout(resting.current);
  useEffect(() => stopResting, []);
  /** Tells the page which tab's key an event came to: a key of the row, or a row of More's menu. */
  const near = (event: { type: string; target: EventTarget }) => {
    stopResting();
    const named = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tab]')?.dataset.tab : undefined;
    const tab = DASHBOARD_TABS.find(id => id === named);
    if (tab === undefined || tab === activeTab) return;
    if (event.type === 'pointerover') resting.current = setTimeout(() => onTabNear?.(tab), REST_MS);
    else onTabNear?.(tab);
  };

  return (
    <>
      <div ref={host} className={styles.host} dangerouslySetInnerHTML={{ __html: html }}
        onPointerOver={near} onPointerLeave={stopResting} onPointerDown={near} onFocus={near} />
      {slot && runActions ? createPortal(runActions, slot) : null}
    </>
  );
}
