/**
 * The keys that scroll a leader's card from the name it stands by, so a
 * visitor with no pointer reads long orders to their end while focus stays on
 * the name (landing/homeRun.ts and LeaderCard.tsx).
 *
 * @module paracosm/dashboard/shared/scrollCard
 */

/**
 * Scrolls a card that is taller than its room by a key pressed on the name it
 * stands by: a line for the arrow keys, the card's height less a line for the
 * page keys, and to either end for Home and End. Says whether the key is one
 * that scrolls it, so the page does not scroll as well.
 */
export function scrollCard(box: HTMLElement, key: string): boolean {
  const room = box.scrollHeight - box.clientHeight;
  if (room <= 1) return false;
  const line = 40;
  const page = Math.max(line, box.clientHeight - line);
  const targets: Readonly<Record<string, number>> = {
    ArrowDown: box.scrollTop + line, ArrowUp: box.scrollTop - line,
    PageDown: box.scrollTop + page, PageUp: box.scrollTop - page,
    Home: 0, End: room,
  };
  const to = Object.hasOwn(targets, key) ? targets[key] : undefined;
  if (to === undefined) return false;
  box.scrollTop = Math.max(0, Math.min(room, to));
  return true;
}
