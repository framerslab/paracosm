/**
 * How much of a scrolling view the consent bar stands over, kept on the view
 * as `--consent-cover`, so its styles leave room to scroll the last control,
 * and the one the keyboard is on, clear of the bar.
 *
 * @module paracosm/dashboard/settings/useConsentCover
 */
import { useLayoutEffect } from 'react';

/** The consent bar's own element, which the page adds a moment after it loads and takes away once it is answered. */
const CONSENT_BAR = 'pcc';

export function useConsentCover(view: { readonly current: HTMLElement | null }): void {
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return undefined;
    let frame = 0;
    let watched: Element | null = null;
    const run = () => {
      frame = 0;
      const bar = document.getElementById(CONSENT_BAR);
      if (bar && bar !== watched) {
        watched = bar;
        sizes?.observe(bar);
      }
      const box = bar?.getBoundingClientRect();
      const covered = box && box.height > 0 ? Math.max(0, Math.round(el.getBoundingClientRect().bottom - box.top)) : 0;
      el.style.setProperty('--consent-cover', `${covered}px`);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    const added = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule);
    run();
    sizes?.observe(el);
    added?.observe(document.body, { childList: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      sizes?.disconnect();
      added?.disconnect();
    };
  }, [view]);
}
