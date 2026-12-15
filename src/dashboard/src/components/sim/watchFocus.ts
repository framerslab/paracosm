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
import { useCallback, useEffect, useRef, useState } from 'react';
import { sendEvent } from '../../analytics/send';
import { createWatchFocusHref, watchFocusFromHref } from '../../tab-routing';

/** How the view was opened. */
export type FocusOpened = 'key' | 'shortcut' | 'address';
/** How the view was closed. */
export type FocusClosed = 'key' | 'shortcut' | 'escape' | 'fullscreen';

export interface WatchFocus {
  /** The view is on and Watch can show it. */
  on: boolean;
  open: (how: FocusOpened) => void;
  close: (how: FocusClosed) => void;
}

/** Elements whose keys a reader is typing into: F is a letter there. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * The focus view's state for a run Watch shows as a stage (`able`: a pair, or
 * a leader of a larger run). Its keys, F and Escape, act on the whole page;
 * Escape first closes a card or a menu that is open.
 */
export function useWatchFocus(able: boolean): WatchFocus {
  const [wanted, setWanted] = useState(() => typeof window !== 'undefined' && watchFocusFromHref(window.location.href));
  const on = wanted && able;
  const entered = useRef(false);
  const counted = useRef(false);

  const open = useCallback((how: FocusOpened) => {
    setWanted(true);
    window.history.replaceState(window.history.state, '', createWatchFocusHref(window.location.href, true));
    sendEvent('watch_focus_opened', { how });
    // Full screen needs a press or a key; the address fills the window.
    const page = document.documentElement;
    if (how !== 'address' && typeof page.requestFullscreen === 'function' && !document.fullscreenElement) {
      page.requestFullscreen().then(() => { entered.current = true; }, () => undefined);
    }
  }, []);

  const close = useCallback((how: FocusClosed) => {
    setWanted(false);
    window.history.replaceState(window.history.state, '', createWatchFocusHref(window.location.href, false));
    sendEvent('watch_focus_closed', { how });
    if (entered.current && document.fullscreenElement) {
      entered.current = false;
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  // An address that opens focused is counted once, when Watch can show it.
  useEffect(() => {
    if (!on || counted.current) return;
    counted.current = true;
    if (!entered.current) sendEvent('watch_focus_opened', { how: 'address' });
  }, [on]);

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
        if (onRef.current) close('shortcut');
        else open('shortcut');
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

  // The page frame stands aside while the view is on.
  useEffect(() => {
    if (!on) return;
    document.documentElement.setAttribute('data-watch-focus', '');
    return () => document.documentElement.removeAttribute('data-watch-focus');
  }, [on]);

  return { on, open, close };
}
