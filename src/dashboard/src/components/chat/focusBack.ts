/**
 * Focus back on the key that opened a menu, a popover or a sheet in Chat.
 *
 * Escape and a close key give the key focus at once. A press outside can
 * have landed on another control, which then keeps the focus it was given;
 * where it landed on no control, the key takes focus, so the keyboard goes
 * on from where it was.
 */

/**
 * Gives focus back to the key something opened from.
 *
 * @param key The key.
 * @param how How it closed: by a key of its own (Escape, Close), or by a press outside it.
 */
export function focusKeyAfter(key: HTMLElement | null, how: 'key' | 'outside'): void {
  if (how === 'key') {
    key?.focus();
    return;
  }
  window.setTimeout(() => {
    // Nothing took focus, or only a part of the page the key stands in did: the press was on no control.
    const taken = document.activeElement;
    if (!taken || taken === document.body || (key !== null && taken.contains(key))) key?.focus();
  }, 0);
}
