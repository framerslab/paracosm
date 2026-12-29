/**
 * The report's place in the address: a turn of the run (`#turn-3`) or a part
 * of the report (`#people`). A press on either is an entry of its own, so Back
 * returns to the one before, as far down as the reader had left it.
 *
 * @module paracosm/dashboard/reports/reportAddress
 */

/** The turn the address names, or null. */
export const turnInHash = (): number | null => {
  const match = /^#turn-(\d+)$/.exec(window.location.hash);
  return match ? Number(match[1]) : null;
};

/** Whether the address names the report itself or one of its parts: the run whole, no turn of it. A source's address (`#cite-3`) is neither. */
export const namesWhole = (): boolean => /^(?:#(?:summary|led|turns|people|toolbox|references|report-details))?$/.test(window.location.hash);

/** What the browser keeps with an entry, apart from the reader's place on it. */
const withoutPlace = (): Record<string, unknown> => {
  const { reportTop: _left, ...kept } = (window.history.state ?? {}) as Record<string, unknown>;
  return kept;
};

/** Names a turn or a part in the address, as an entry of its own, and leaves on the entry before it how far down the report stood. */
export function goTo(hash: string, root: HTMLElement | null): void {
  const url = new URL(window.location.href);
  url.hash = hash;
  if (url.href === window.location.href) return;
  const kept = withoutPlace();
  if (root) window.history.replaceState({ ...kept, reportTop: root.scrollTop }, '');
  window.history.pushState(kept, '', url);
}

/** Puts another turn, or none, in the place of the one the address names. */
export function renameTurn(turn: number | null): void {
  const url = new URL(window.location.href);
  url.hash = turn === null ? '' : `turn-${turn}`;
  window.history.replaceState(window.history.state, '', url);
}

/** How far down the report stood when the reader left this entry by a press, taken once; null for an entry they did not leave so. */
export function takePlace(): number | null {
  const top = (window.history.state as { reportTop?: unknown } | null)?.reportTop;
  if (typeof top !== 'number') return null;
  window.history.replaceState(withoutPlace(), '');
  return top;
}
