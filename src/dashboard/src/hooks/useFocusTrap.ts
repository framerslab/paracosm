import { useEffect, useRef } from 'react';

/**
 * Traps keyboard focus inside a dialog while it is open. On activation
 * the first focusable descendant receives focus (or the container
 * itself when nothing inside is focusable), Tab cycles within the
 * container over the controls in its Tab order, and the previously-focused
 * element is restored when the dialog closes.
 *
 * Usage:
 *   const ref = useFocusTrap<HTMLDivElement>(isOpen);
 *   return <div ref={ref} role="dialog" tabIndex={-1}>…</div>;
 *
 * @param active Whether the trap is currently engaged. Toggle with the
 *   dialog's open state.
 * @param opener Explicit return target when opening the dialog moves focus
 *   before the trap can record it.
 */
export function useFocusTrap<T extends HTMLElement>(active: boolean, opener?: HTMLElement) {
  const containerRef = useRef<T | null>(null);

  useEffect(() => {
    if (!active) return;
    const previouslyFocused = opener ?? document.activeElement;
    const container = containerRef.current;
    if (!container) return;

    const focusables = (): HTMLElement[] => {
      const nodes = container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      // A control taken out of the Tab order (tabindex -1) is not a stop: Tab never
      // lands on it, so the trap must not wait for it before it wraps.
      return Array.from(nodes).filter(el => el.tabIndex >= 0 && !el.hasAttribute('aria-hidden') && el.offsetParent !== null);
    };

    const first = focusables()[0];
    if (first) first.focus();
    else container.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const idx = items.indexOf(document.activeElement as HTMLElement);
      const lastIdx = items.length - 1;
      if (e.shiftKey) {
        if (idx <= 0) {
          e.preventDefault();
          items[lastIdx].focus();
        }
      } else if (idx === lastIdx || idx === -1) {
        e.preventDefault();
        items[0].focus();
      }
    };

    container.addEventListener('keydown', onKey);
    return () => {
      container.removeEventListener('keydown', onKey);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [active, opener]);

  return containerRef;
}
