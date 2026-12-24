/**
 * What a small window over the page shares with the key that opens it: where
 * it stands, what closes it, and where Tab goes in one that covers the page.
 * The Library's row of controls and the Event Log's use it.
 *
 * @module paracosm/dashboard/shared/popover
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';

/** A popover's width, and the room it keeps from the window's edge. */
const POPOVER_WIDTH = 320;
const EDGE = 8;

/**
 * A popover's place over the page, from its key: under it, or over it where
 * there is more room there and too little under, moved left as far as its
 * width needs to stay in the window, and no taller than the room it has. A panel that scrolls would cut off a popover hung
 * inside it. The popover follows its key when the row it stands in lays out
 * anew, as when a choice changes the key's words. A scroll that moves the
 * key, or a resize, closes it; a scroll that leaves the key where it is does
 * not.
 */
export function usePlace(open: boolean, close: () => void, box: RefObject<HTMLElement | null>, key: RefObject<HTMLElement | null>): CSSProperties {
  const [place, setPlace] = useState<CSSProperties>({});
  const keyAt = useRef({ top: 0, left: 0 });
  const measure = useCallback(() => {
    const rect = key.current?.getBoundingClientRect();
    if (!rect) return;
    keyAt.current = { top: rect.top, left: rect.left };
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * EDGE);
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
    const top = rect.bottom + 4;
    const under = window.innerHeight - top - EDGE;
    const over = rect.top - 4 - EDGE;
    const above = under < 160 && over > under;
    const maxHeight = Math.max(0, Math.min(window.innerHeight * 0.7, above ? over : under));
    const next: CSSProperties = above ? { bottom: window.innerHeight - rect.top + 4, left, width, maxHeight } : { top, left, width, maxHeight };
    setPlace(was => (was.top === next.top && was.bottom === next.bottom && was.left === left && was.width === width && was.maxHeight === maxHeight ? was : next));
  }, [key]);
  useLayoutEffect(() => {
    if (open) measure();
  });
  useEffect(() => {
    if (!open) return;
    const scrolled = (event: Event) => {
      if (box.current?.contains(event.target as Node)) return;
      const rect = key.current?.getBoundingClientRect();
      if (rect && Math.abs(rect.top - keyAt.current.top) < 1 && Math.abs(rect.left - keyAt.current.left) < 1) return;
      close();
    };
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close, box, key]);
  return place;
}

/** Tab and Shift+Tab go round a modal's own keys and fields, never to the page behind it. */
export function keepTabInside(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')]
    .filter(el => el.offsetParent !== null);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** What a press gives focus to by itself: a key, a link, a field, a row of a list. */
const OWN_FOCUS = 'a[href], button, input, select, textarea, summary, [contenteditable="true"], [role="button"], [role="link"], [role="option"], [role="radio"], [role="tab"], [data-run-card]';

/** Closes a popover on a press outside `box` or on Escape, and gives focus back to `key`. */
export function useDismiss(open: boolean, close: () => void, box: RefObject<HTMLElement | null>, key: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (box.current?.contains(event.target as Node) || key.current?.contains(event.target as Node)) return;
      close();
      // A press on a control (a key, a field, a row) gives focus to it; any
      // other press gives it back to the key, once the press's own focus
      // change (to the page, or to a panel that holds focus) has happened.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(OWN_FOCUS)) return;
      setTimeout(() => key.current?.focus(), 0);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
      key.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open, close, box, key]);
}
