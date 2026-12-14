import { useEffect, type RefObject } from 'react';
import { pressReachesControl } from '../../../hooks/useFocusTrap.js';

/**
 * Closes an open card by Escape and by a press outside it. `onClose` gets
 * whether focus goes back to the key that opened the card: not when the press
 * outside landed on another control, which takes focus itself.
 */
export function usePinnedClose(open: boolean, card: RefObject<HTMLElement | null>, onClose: (restoreOpener?: boolean) => void): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // A dialog over the card closes first.
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      onClose();
    };
    const outside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || card.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[aria-modal="true"]')) return;
      const restoreOpener = !pressReachesControl(target);
      if (restoreOpener) event.preventDefault();
      onClose(restoreOpener);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', outside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', outside);
    };
  }, [open, card, onClose]);
}
