/**
 * What the Library says while the browser is offline: one sentence over
 * what loaded before, and "inactive while offline" in the name of every
 * control that has to ask the server. What the browser holds itself (its
 * kept runs, the view, a run read before) goes on working.
 *
 * @module paracosm/dashboard/library/offline
 */

/** Over the rows or cards that loaded before. */
export const OFFLINE_LIST = 'You are offline. The list shows what loaded before; it refreshes when you are back online.';
/** Where the server's list was never read: the browser's own runs stand under it. */
export const OFFLINE_KEPT = 'You are offline. Runs kept on the server show when you are back online.';
/** Where the example runs were never read. */
export const OFFLINE_EXAMPLES = 'You are offline. Example runs load when you are back online.';
/** In the panel of a run not read before. */
export const OFFLINE_RUN = 'You are offline. This run opens when you are back online.';
/** Over the list, where a link names a second run beside the open one that was not read before. */
export const OFFLINE_PARTNER = 'You are offline. The second run opens when you are back online.';

/** A control's name, which says when it is inactive because the browser is offline. */
export function offlineName(name: string, online: boolean): string {
  return online ? name : `${name}, inactive while offline`;
}

/** The sentence that names a panel's inactive keys: "Compare, Replay, Export and Delete are inactive while offline." */
export function inactiveKeysWords(keys: readonly string[]): string {
  const listed = keys.length > 1 ? `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}` : keys.join('');
  return `${listed} ${keys.length === 1 ? 'is' : 'are'} inactive while offline.`;
}

/** How many answers {@link keepLast} holds. */
const KEPT_ANSWERS = 5;

/**
 * Keeps the last few answers a panel read, by key, so a run read before
 * shows as read while the browser is offline. The oldest goes first.
 */
export function keepLast<T>(kept: Map<string, T>, key: string, value: T, most = KEPT_ANSWERS): void {
  kept.delete(key);
  kept.set(key, value);
  while (kept.size > most) kept.delete(kept.keys().next().value as string);
}
