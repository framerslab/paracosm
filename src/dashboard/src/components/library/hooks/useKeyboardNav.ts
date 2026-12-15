import * as React from 'react';

/** An open dialog over the list: a popover, the Filters sheet, a question. */
const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"]';

/**
 * The Library's keys on the window: / and Cmd or Ctrl+K go to the search,
 * j, k and the Up and Down arrows move between the runs, Enter opens the
 * run in focus and Escape closes the open run. A key pressed inside an
 * open dialog belongs to that dialog and reaches none of them.
 */
export function useKeyboardNav(opts: {
  enabled: boolean;
  cardSelector: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenFocused: (cardEl: HTMLElement) => void;
  onClose: () => void;
}): void {
  const { enabled, cardSelector, searchInputRef, onOpenFocused, onClose } = opts;

  React.useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    function handler(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target instanceof Element && target.closest(OPEN_DIALOG)) return;
      const inputlike = !!(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));

      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !inputlike) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (inputlike) return;

      if (e.key === 'Escape') {
        // An Escape something on the page already took (a card pinned on a field closes by it) closes nothing more.
        if (e.defaultPrevented) return;
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        focusNext(cardSelector, +1);
        return;
      }

      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        focusNext(cardSelector, -1);
        return;
      }

      if (e.key === 'Enter') {
        const focused = document.activeElement as HTMLElement | null;
        if (focused && focused.matches(cardSelector)) {
          e.preventDefault();
          onOpenFocused(focused);
        }
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, cardSelector, searchInputRef, onOpenFocused, onClose]);
}

function focusNext(selector: string, delta: -1 | 1): void {
  const cards = Array.from(document.querySelectorAll(selector)) as HTMLElement[];
  if (cards.length === 0) return;
  const current = document.activeElement as HTMLElement | null;
  const idx = current ? cards.indexOf(current) : -1;
  const next = cards[(idx + delta + cards.length) % cards.length] ?? cards[0];
  next.focus();
}
