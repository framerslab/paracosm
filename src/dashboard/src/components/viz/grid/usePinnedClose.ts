import { useEffect, type RefObject } from 'react';
import { pressReachesControl } from '../../../hooks/useFocusTrap.js';

/** How far a finger may move and still tap. */
const TAP_PX = 10;

/**
 * The conversation that stands beside the run (App.tsx), and the keys that open it. A person asks there about the card
 * they read, so a press in it leaves the card, and one that opens it puts the card away and does not close it.
 */
const TALK_BESIDE = '[data-chat-place="beside"], [data-talk-key]';

/**
 * Closes an open card by Escape and by a press outside it, where a press in
 * the conversation beside the run, or on its key, is none. `onClose` gets whether focus goes
 * back to the key that opened the card: not when the press outside landed on
 * another control, which takes focus itself.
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
    const outside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node) || card.current?.contains(target)) return;
      if (target instanceof Element && target.closest(`[aria-modal="true"], ${TALK_BESIDE}`)) return;
      const restoreOpener = !pressReachesControl(target);
      if (restoreOpener) event.preventDefault();
      onClose(restoreOpener);
    };
    document.addEventListener('keydown', onKey);
    // A finger's tap: some phones send no mouse events for a tap on a part of the page that takes none. A swipe is no tap.
    let down: { x: number; y: number } | null = null;
    const onDown = (event: PointerEvent) => { down = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null; };
    const onUp = (event: PointerEvent) => {
      if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < TAP_PX) outside(event);
      down = null;
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerup', onUp);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
    };
  }, [open, card, onClose]);
}
