import type { WatchTurn } from '../../tab-routing';

/**
 * Watch's run status while a live run plays: which turn is running. A turn
 * arrives with its crisis and runs until each colony's `turn_done` for it is
 * in, so the newest turn is running until then and the turn after it once it
 * is done. Only when the last turn is done have all turns arrived.
 *
 * @param newest The newest turn that has arrived.
 * @param newestDone Every colony's `turn_done` for the newest turn is in.
 * @param turns The run's number of turns.
 */
export function runningTurnLine(newest: number, newestDone: boolean, turns: number): string {
  if (newest >= turns && newestDone) return 'All turns have arrived.';
  return `Turn ${newestDone ? newest + 1 : newest} is running.`;
}

/** What the run line's live region says, and the position it was said for. */
export interface Announcement {
  position: WatchTurn | 0;
  text: string;
}

/**
 * What the run line's live region says now: the words said when the position
 * came on screen, kept while it stays. A screen reader hears each turn once,
 * as it comes, even when its crisis title or the run's length arrives a
 * moment later; a new position is said in full.
 */
export function heldAnnouncement(said: Announcement, position: WatchTurn | 0, text: string): Announcement {
  return said.position === position ? said : { position, text };
}
