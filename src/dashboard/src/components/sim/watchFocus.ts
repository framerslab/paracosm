/**
 * Watch's focus view: the run's fields fill the screen with the play bar alone
 * at their foot, and the page's header, the saved-run line, the verdict line,
 * the trace, the figures and the foot stand aside (#615).
 *
 * The view opens from the play bar's Focus key, the F key or the address
 * (`watchFocus=1`), and closes by Exit focus, Escape or F. A press asks the
 * browser for its full screen where it has one; where it has none (an iPhone
 * gives a page none) and from the address (a browser asks for a press first)
 * the view fills the window. Leaving the browser's full screen leaves the view.
 * The page frame reads `data-watch-focus` on the document element
 * (App.module.scss), so no part of it is unmounted: the turn, the speed and
 * the header's own state are where they were.
 *
 * @module paracosm/dashboard/sim/watchFocus
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sendEvent } from '../../analytics/send';
import { createWatchFocusHref, watchFocusFromHref } from '../../tab-routing';

/** How the view was opened. */
export type FocusOpened = 'key' | 'shortcut' | 'address';
/** How the view was closed. */
export type FocusClosed = 'key' | 'shortcut' | 'escape' | 'fullscreen';

/** Watch's focus view as the page reads it: whether it is on, and its ways in and out. */
export interface WatchFocus {
  /** The view is on and Watch can show it. */
  on: boolean;
  /** Opens the view, asking the browser for its full screen where a press allows it. */
  open: (how: FocusOpened) => void;
  /** Closes the view and leaves the browser's full screen it opened. */
  close: (how: FocusClosed) => void;
}

/** Elements whose keys a reader is typing into: F is a letter there, and in the conversation beside the run every key is its own. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-chat-place]';

/**
 * The focus view's state for a run Watch shows as a stage (`able`: a pair, or
 * a leader of a larger run). Its keys, F and Escape, act on the whole page;
 * Escape first closes a card or a menu that is open. `before` runs as the view
 * opens, while the page it covers still stands, so Watch can keep its place.
 */
export function useWatchFocus(able: boolean, before: () => void): WatchFocus {
  const [wanted, setWanted] = useState(() => typeof window !== 'undefined' && watchFocusFromHref(window.location.href));
  const on = wanted && able;
  /** The view was asked for: full screen that comes after it closed is left again. */
  const wantedNow = useRef(wanted);
  const mounted = useRef(false);
  const entered = useRef(false);
  /** The page opened on an address that asks for the view, which is counted once Watch shows it. */
  const fromAddress = useRef(wanted);
  const beforeRef = useRef(before);
  beforeRef.current = before;

  const leaveFullScreen = useCallback(() => {
    entered.current = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);

  const open = useCallback((how: FocusOpened) => {
    beforeRef.current();
    fromAddress.current = false;
    wantedNow.current = true;
    setWanted(true);
    window.history.replaceState(window.history.state, '', createWatchFocusHref(window.location.href, true));
    sendEvent('watch_focus_opened', { how });
    // Full screen needs a press or a key; the address fills the window.
    const page = document.documentElement;
    if (how !== 'address' && typeof page.requestFullscreen === 'function' && !document.fullscreenElement) {
      page.requestFullscreen().then(() => {
        entered.current = true;
        // Closed while the browser was still opening its full screen: leave it.
        if (!wantedNow.current || !mounted.current) leaveFullScreen();
      }, () => undefined);
    }
  }, [leaveFullScreen]);

  const close = useCallback((how: FocusClosed) => {
    wantedNow.current = false;
    setWanted(false);
    window.history.replaceState(window.history.state, '', createWatchFocusHref(window.location.href, false));
    sendEvent('watch_focus_closed', { how });
    if (entered.current) leaveFullScreen();
  }, [leaveFullScreen]);

  // An address that opens focused is counted once, when Watch can show it.
  useEffect(() => {
    if (!on || !fromAddress.current) return;
    fromAddress.current = false;
    sendEvent('watch_focus_opened', { how: 'address' });
  }, [on]);

  // Back and Forward bring the view of the address they reach: a browser gives full screen to a press alone.
  useEffect(() => {
    const onHistory = () => {
      const asked = watchFocusFromHref(window.location.href);
      if (asked === wantedNow.current) return;
      if (asked) beforeRef.current();
      wantedNow.current = asked;
      setWanted(asked);
      if (!asked && entered.current) leaveFullScreen();
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, [leaveFullScreen]);

  // Another tab of the dashboard takes the screen: the browser's full screen goes with the view.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (entered.current) leaveFullScreen();
    };
  }, [leaveFullScreen]);

  // The browser's own way out of full screen (its Escape, a swipe) leaves the view.
  const onRef = useRef(on);
  onRef.current = on;
  useEffect(() => {
    const left = () => {
      if (document.fullscreenElement || !entered.current) return;
      entered.current = false;
      if (onRef.current) close('fullscreen');
    };
    document.addEventListener('fullscreenchange', left);
    return () => document.removeEventListener('fullscreenchange', left);
  }, [close]);

  // F opens and closes the view; Escape closes it once nothing open on the page takes the key first.
  useEffect(() => {
    if (!able) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(TYPING) || document.querySelector('[aria-modal="true"]')) return;
      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        if (onRef.current) {
          close('shortcut');
          return;
        }
        const from = document.activeElement;
        open('shortcut');
        // The key that had focus may stand aside with the header or the trace: focus goes to Exit focus, not to nothing.
        requestAnimationFrame(() => {
          if (from && from !== document.body && (!from.isConnected || from.getClientRects().length === 0)) {
            document.querySelector<HTMLElement>('[data-focus-key]')?.focus({ preventScroll: true });
          }
        });
      } else if (event.key === 'Escape' && onRef.current) {
        if (document.querySelector('#tabpanel-sim [role="dialog"], #tabpanel-sim [role="menu"]')) return;
        event.preventDefault();
        close('escape');
      }
    };
    // Read before the page's own handlers, while a card or a menu that takes Escape is still open.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [able, open, close]);

  // The page frame stands aside while the view is on, from the moment it is drawn.
  useLayoutEffect(() => {
    if (!on) return;
    document.documentElement.setAttribute('data-watch-focus', '');
    return () => document.documentElement.removeAttribute('data-watch-focus');
  }, [on]);

  return { on, open, close };
}
