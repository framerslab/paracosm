/**
 * Which page the Library is: a visitor's own list, or a first visit's example
 * runs. The two share a heading and little else, so the tab draws neither
 * until what it has read says which one it is, and its placeholder stands
 * meanwhile (LibraryPlaceholder.tsx).
 *
 * @module paracosm/dashboard/library/libraryPage
 */
import type { SessionsStatus } from '../../hooks/useSessions';

/** What the Library has read so far, as far as it tells the two pages apart. */
export interface LibraryReads {
  /** Offline, no read is waited for: the page says what it could not read. */
  online: boolean;
  runs: {
    /** How many runs of the visitor's the server lists; null until it has answered. */
    total: number | null;
    /** The answer in hand is to the list asked for now, at a page it has. */
    current: boolean;
    /** The read failed: its line and Retry show on the list's page. */
    failed: boolean;
    /** The read has waited past the stall time, which says so there too. */
    stalled: boolean;
  };
  /** The address or the control row narrows the list, which only a list of the visitor's own can be. */
  filtered: boolean;
  /** The list asked for is the server's example runs, chosen in the scenario filter. */
  examplesChosen: boolean;
  /** The visitor's saved replays. */
  sessions: SessionsStatus;
  /** The server has said which of the runs this browser keeps it holds too. */
  keysRead: boolean;
  /** A run this browser keeps may be a copy of an example, and the examples are not read. */
  copiesWaiting: boolean;
  /** Runs of the visitor's the server's list does not count: kept in this browser only, or saved with no record. */
  kept: number;
  /** The server's example runs: `settled` once read, failed or past the stall time. */
  examples: 'waiting' | 'settled';
}

/**
 * True on a first visit: the server holds no run of this visitor's at all,
 * and neither does this browser. A list of saved replays that did not load
 * tells nothing, so it never makes a first visit.
 */
export function isFirstVisit({ runs, filtered, examplesChosen, sessions, keysRead, copiesWaiting, kept }: LibraryReads): boolean {
  return runs.total === 0 && !runs.failed && !filtered && !examplesChosen
    && (sessions === 'ready' || sessions === 'unavailable') && keysRead && !copiesWaiting && kept === 0;
}

/**
 * True while a read the page depends on is out, so the Library cannot say
 * which page it is, or knows it is a first visit with no example to show yet.
 */
export function pageWaits(reads: LibraryReads): boolean {
  if (!reads.online) return false;
  if (reads.examplesChosen) return reads.examples === 'waiting';
  if (reads.runs.failed || reads.runs.stalled) return false;
  if (reads.runs.total === null || !reads.runs.current) return true;
  // A list of the visitor's own: a run of theirs, or filters, which a first visit has none of.
  if (reads.runs.total > 0 || reads.filtered || reads.kept > 0) return false;
  // Saved replays that did not load say so on the list's page, with Retry.
  if (reads.sessions === 'error') return false;
  if (!isFirstVisit(reads)) return true;
  return reads.examples === 'waiting';
}
