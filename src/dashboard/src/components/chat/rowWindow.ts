/**
 * Which rows of a long list are drawn: the rows in view of the list's own
 * scroller and a few around them, never more than 40. The rows are one
 * height, so the list keeps its whole length (the room of the rows that
 * are not drawn is padding) and the scroller's thumb says where one is.
 *
 * Used where Chat can hold more rows than a page should draw: 2,000 people
 * in one colony, 300 colonies in the picker.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 1, "at a limit".
 */

/** The most rows drawn at a time. */
export const ROWS_DRAWN = 40;

/** The rows to draw, and the room the others take above and below them. */
export interface RowWindow {
  /** The first row drawn, from 0. */
  first: number;
  /** One past the last row drawn. */
  end: number;
  /** The height, in px, of the rows above the first drawn. */
  above: number;
  /** The height, in px, of the rows below the last drawn. */
  below: number;
}

/**
 * The window of rows to draw for a scroller's place.
 *
 * @param count How many rows the list holds.
 * @param rowHeight The height of one row, in px.
 * @param scrollTop How far the scroller is scrolled, in px.
 * @param viewHeight The scroller's own height, in px.
 */
export function rowWindow(count: number, rowHeight: number, scrollTop: number, viewHeight: number): RowWindow {
  if (count <= ROWS_DRAWN) return { first: 0, end: count, above: 0, below: 0 };
  const inView = Math.max(1, Math.ceil(viewHeight / rowHeight));
  // The rows in view stand in the middle of the window, so a scroll either way has rows ready.
  const lead = Math.max(0, Math.floor((ROWS_DRAWN - inView) / 2));
  const top = Math.max(0, Math.floor(scrollTop / rowHeight));
  const first = Math.max(0, Math.min(count - ROWS_DRAWN, top - lead));
  const end = first + ROWS_DRAWN;
  return { first, end, above: first * rowHeight, below: (count - end) * rowHeight };
}

/**
 * Where to scroll so a row is in view: the scroller's place unchanged
 * where the row already is, else the nearest place that shows it whole.
 */
export function scrollToRow(index: number, rowHeight: number, scrollTop: number, viewHeight: number): number {
  const top = index * rowHeight;
  if (top < scrollTop) return top;
  if (top + rowHeight > scrollTop + viewHeight) return top + rowHeight - viewHeight;
  return scrollTop;
}
